# The dots — loading motion

> Rebuilt 5 Dec 2026 (UV: "just dots"; DECISIONS 5 Dec). The first engine (26 Oct to 4 Dec: one travelling set that traced results and raced rings, 34 solo and group moves) is in git before that date; its spec and prototype are in `docs/archive/`.

## 1. What it is

**Three or four dots on whatever was tapped, while its call is out** (UV, 8 Dec: "show the dots animation on the element they just interacted with… There will be no more cruise. Dots show up and disappear on elements"). Inside the edges of what was tapped: a button, anything typed into, the score squares; on the part of a card that is loading (UV, 9 Dec; small beside a field and the squares earlier that day, then "Where we show dots next to elements, show them on the elements themselves"). They appear the moment it is tapped, play an animation, and are gone when the call is back. Nothing travels from one target to the next and nothing is traced: the tapped thing has already shown its change (UV, 5 Dec: "all input should react first and then complete the network call so that user can move on"), so the dots only say that the network is still being asked. Just dots: no trails, glow, blur or anything else drawn. Each casts the site's hard shadow, and the 3D look is the old one (a sphere round the target, a nearer dot bigger and brighter).

A target is neither dimmed nor blocked while it waits; it can be used again at once. **No call, no dots**: a change that saves nothing shows and that is all. Something loading with the page (`track`) is still hidden until it is back (UV, 28 Oct: nothing fades in before it is ready).

## 2. Files

| File | Job |
|---|---|
| `scripts/dots.js` | The engine, `TDCDots`. On every page (`layout.html`, after `tdc.js`) |
| `scripts/dots-scenes.js` | The animations, `TDCDotScenes` (§4). On every page, just before `dots.js` |
| `stylesheets/dots.css` | The layer, the dots and their shadows, a loading target hidden, the reduced-motion breath, the error line, the folding group's spot |
| `variables.css` `--dots-*` | Every size and time (§5), on the main sandbox's Dots group |
| `sandbox/dots/` + `scripts/sandbox-dots.js` | `/sandbox/dots/`: real components that pretend to call the network; any animation on repeat; motion; page load; every failure |
| `sandbox/animations/` + `scripts/sandbox-animations.js` | `/sandbox/animations/`, the animation picker: every animation on its own ring, on the real engine (§4) |
| `sandbox/loop/` + `scripts/sandbox-loop.js` | `/sandbox/loop/`, the loop (UV, 9 Dec): every animation the site picks among (not `off`), each in its own outlined card, played inside the card's square as on a button, its number (its place in `dots-scenes.js`, kept when another is taken out) and name under it; nothing to press. Where UV chooses which of the picker's come over |
| `scripts/tdc.js` (`TDC.writer`, `TDC.busy`, `TDC.groupDots`), `scripts/tdc-controls.js`, `scripts/nav.js`, the tab bars, the fixtures page, `scripts/match.js`, `scripts/pull-refresh.js` | Where the site hands its calls to the dots (§7) |
| `scripts/loader.js` + `stylesheets/loader.css` | The loading screen (§9, §9a); what is under it gets no dots |

## 3. How it works

**The API.** `TDCDots.serve(el, promise, opts)` for a tap, `TDCDots.track(el, promise, opts)` for something loading with the page; the options are in the header of `dots.js`. Both return the promise. A target already served is not served twice: the dots wait for every call. `opts.reveal` runs when a call settles, either way, so a page can put back what the database holds (the change was already shown).

**One set per target.** Since nothing travels, each target being served has its own set: four spans for the shadows, then four for the dots, in one fixed layer over the screen (`div.tdc-dots`, `z-index` 1000, `pointer-events: none`); **a target in a pop-up card gets a layer inside that card** (kept its last child), since a card is a modal `<dialog>` in the browser's top layer, over anything the page has; while the card is moved (rising, dragged) the dots are placed against its layer. Moved by `transform` and `opacity` only. One `requestAnimationFrame` drives every set and stops when there are none, so an idle page costs nothing (`TDCDots.playing`; page-light.js holds the light meanwhile, UV 30 Oct).

**The target's life.** `data-dots="busy"` from the serve until the last call is back; then `"revealing"` while the dots leave (`--dots-out`), then the attribute goes. Served again while revealing, the old set goes at once and a new one starts. The match page's idle controller and its info ring read these (`docs/systems/matches.md`).

**Where they play: the ring.** Measured every frame, so scrolling or a layout change never strands them.

| Target | Its ring |
|---|---|
| A switch or three-way switch (`.tdc-switch-knob`, `.tdc-tri-knob`) | **Its knob**, inside its edges, followed as it slides (UV, 9 Dec: "show the dots on the toggle handle rather than just above the toggle area"; the ring inside a knob is hidden since 7 Nov, so until then they played on the middle of the whole switch) |
| Holding a ring icon (`.tdc-ring circle.ring`) | That circle |
| `line: true` (a ring drawn by its own border: the match page's info ring, the pull's ring, the picker's cards) | The middle of the border |
| `opts.beside` (nothing asks for it now) | **Beside it, small**: a ring `--dots-beside` across (the target's height if smaller), 6px after its right edge, after its last part for a row of parts; on the left if it would pass the screen's edge. Every field, search, stepper and the score squares had it until UV, 9 Dec: "Where we show dots next to elements, show them on the elements themselves" |
| Anything on a pop-up card | Its own place as below, **and the card's top right as well** for as long as anything on the card waits (UV, 9 Dec: "On pop-up cards only, if a card is busy with a network call (any element on the card), then show the dots animation in top right of the card as well as on the element"): `cornerToo` serves a spot over the right end of the card's head (`.tdc-card-spot`, a `--card-dots-size` square, bigger than the head so its dots are bigger, UV: "let them show bigger"; taking no room) with each call, so it waits for every one |
| Anything else, a field, a search, a stepper and the score squares included | **Inside its edges** (UV, 9 Dec: "For buttons, etc., the dots should sit inside the boundaries of the element"): its shorter side, centred, less a dot's reach, so no dot passes it. `fake: true` forces this on something holding ring icons |

A target that has left the page keeps its last place; `opts.follow` finds the element drawn in its place and the set moves there. A target hidden by the page (0 by 0) keeps its last place too.

**Size.** A dot of an animation's size 1 is `--dots-size` (a quarter) of the ring's radius across, kept between `--dots-size-min` and `--dots-size-max`; the animation scales each dot from there (depth, a ball, a moon), and none is smaller than 2px.

**Colour.** The line they play on: a ring icon's ring; a `line` target's border (else its text). On anything filled, its words' colour, which stands out on it (Claude's, 5 Dec: with no dimming, the old background colour vanished on a filled button); else its border, else its text. Read once, at the serve.

**The hard shadow.** Every dot has one, as every shadow on the site (UV, 3 Dec): `--nm-dark` (black at `--nm-shadow-alpha`), no blur, pushed along the page's light (`--nm-x` / `--nm-y`, set by page-light.js) by a share of the page's shadow: `--dots-shadow-near` for a dot on the page, rising to `--dots-shadow-far` at the top of its sphere. So a dot that hops off the page casts further, and a pool ball's shadow sits at its foot. The shadow is the same size and turn as its dot and is drawn under every dot of its set.

**Which animation.** Forced first (`TDCDots.force`: the sandbox, the pull), then the serve's `move` (an animation's id, or a category: the match page's idle asks for `pool`), else one at random by weight, never the one just played. Each round lasts the animation's `show`; at the end a random set picks again and slides from where its dots are into the next over `BLEND` (320 ms), so there is no jump. A forced or named one repeats (new random numbers each round for a `fade` or `reroll` one). `from: 'centre'` opens the dots out of the middle; `end: 'gather'` gathers them into it as they leave.

**Appearing and leaving.** In over `--dots-in`, growing from 0.6 of their size; out over `--dots-out`, shrinking to half, or gathered over 450 ms.

**Something loading with the page (`track`).** It holds the loading screen (`TDCLoader.hold`). Nothing for `GRACE` (150 ms), so an instant load shows nothing; then it is hidden (`data-dots-load`) and its own dots play on it; when it is back it fades in over `--dots-out`. Under the loading screen there are no dots, and it is shown at once when back. When the screen goes (`tdc-loader`), anything still waiting gets its dots then.

**Reduced motion.** `prefers-reduced-motion`, unless the root says `data-motion="reduce"` or `"full"` (the profile menu, the sandbox); followed live. No dots: a tapped target breathes (`data-dots-calm`, opacity 1 to `--dots-pulse-dip` over `--dots-pulse`). The nav's icon no longer dives meanwhile (UV, 9 Dec: the diver is the page's loading screen only; §9a). Taking the breath off starts from where it had the target, not a snap.

**Failures.** Never silent: the console with `[Dots]`, and "TDC (Error): …" on the page's own status line (`opts.status`) or the dots' line at the foot of the screen for 6 s.

| Failure | What happens |
|---|---|
| Served or tracked when not on the page | Reported; its `reveal` still runs when the call is back |
| A call with no answer after `HANG` (20 s) or `opts.timeout` | Reported; its dots go. If it is answered later its `reveal` runs then |
| A `reveal` that throws | Reported; the dots still go |
| An animation that throws | Reported once ("the … animation went wrong, so it is left out"); it is never picked again on that page, and the set goes on with another |
| The engine throws in a frame | Reported; every set hidden; each target still ends when its call is back; the next tap starts afresh |
| A call that fails | Not the dots' failure: they go as for any answer, and the page says why |
| A target removed mid-call | Not a failure: its dots stay where it was (or follow it) until the call is back |

## 4. The animations

`scripts/dots-scenes.js`, one entry each: `{ id, name, cat, note, show, loop | fade, weight, off, run(p, R, n) }`. `run` returns up to four dots on the ring's scale (centre 0, line 1, y down) with depth `z` (order), height `h` (the shadow), size `s`, opacity `a`, and a squash `sx`, `sy` turned by `rot`. Nothing else can be drawn. A `loop` scene ends where it began; a `fade` scene fades in and out (`[in, out]`) and is drawn afresh each round. A new animation is one entry; `off: true` keeps it out of the random pick (still playable by name); the ones off are the `OFF` list at the file's foot. **53 today, 16 on** (UV, 9 Dec, on `/sandbox/loop/`: 18, 19, 20, 28, 31, 32, 33, 34, 40, 43, 45, 47, 48, 50, 51, 52; every pool shot off; all 53 on from 5 Dec):

| Category | What | |
|---|---|---|
| **Pool** (`pool`, weight 3: picked three times as often) | 14: Stop shot, Screw back, Follow through, Cut, Bank, Combination, Cannon, Jump shot, Massé, Kick shot, Lag, Safety, Break, Rack | A table seen at a slant (`onTable`: across the screen, the far side smaller, inside the ring); nothing of it drawn, the cushions and pockets felt from how the balls move. A small dot above the cloth is the cue's tip: it addresses, draws back, strikes and follows through. Played on a small physics model (`simulate`: drag and rolling friction, elastic balls, cushions keeping `bank` of the speed, a pocket's mouth catching a ball that meets the cushion near it, spin after the cue ball's first contact, a script for a jump's flight or a massé's curve). Each set-up is worked out from random numbers (ghost-ball aiming, `bankX` for banks and kicks, the right angle for a cannon) and played once per round; one that misses or pots the cue ball is set up again (up to ten times), measured clean in 60 of 60 runs each. Balls about twice a real ball's size against the table, so they read on a small ring (Claude's) |
| **On the ring** (`ring`) | 24: Hop, Splat, Dive, Over and under, Tilt, Spiral, Weave, Zigzag, Reverse, Wobble, Jitter, Shoot, Settle, Burst, Collide, Wave, Binary, Moons, Atom, Spinning ball, Conga, Steamroll, Black hole, Merge | The site's moves before 5 Dec, each one scene for all four dots, on the sphere (`sp`: bigger and brighter in front). Redrawn where a dot landed on a spot still taken (Over and Under became one swap, Shoot a full lap, Jitter a dash together); trails, the black hole's disc, the shadows' floor and pool's drawn cushion gone |
| **From the picker** (`picked`) | 15: Night sky, Fireflies, Shooting star, Follow through, Arcs, Binary counter, Brownian motion, Heat, Polar satellites, Meridians, Breathing ball, Orbiting rings, Break in the ring, Swarm, Breathe | The picker's scenes that were three or four dots with nothing else drawn and no shape-shifting, on the ring's scale; their trails and glow left out. The other 122 needed lines, floors or shapes and went (UV, 5 Dec) |

Every animation is checked by running it whole in Node (scratch scripts, not kept): three or four dots, no invalid number, every dot's centre within the ring, no two dots resting on the same spot (Merge does on purpose).

**The animation picker** (`/sandbox/animations/`): every animation in its own card, played by the real engine (`serve` with `move` and `line`, on a call that never returns) while the card is on the screen and let go when it scrolls away; The loop plays the selection in turn. "In the selection" starts as the site has it; changes are kept in the browser (`tdc.dots.selection`) and Copy the list hands them to Claude to set `off` in `dots-scenes.js`. Nothing there changes the site.

## 5. Tokens

| Token | Default | What |
|---|---|---|
| `--dots-beside` | 24px | Across the dots beside a target, when a serve asks (§3); `--dots-ring-margin` went with the dots round a target (UV, 9 Dec) |
| `--dots-size` | 0.25 | A dot of size 1: this share of the ring's radius across |
| `--dots-size-min` / `--dots-size-max` | 4px / 14px | ...kept between these |
| `--dots-in` | 0.15s | The dots appearing |
| `--dots-out` | 0.25s | The dots leaving, and something loaded fading in. Other stylesheets use it (and `--dots-in`) for the same moments: the + / – hiding, the match page's info ring |
| `--dots-shadow-near` / `--dots-shadow-far` | 0.15 / 0.5 | A dot's shadow on the page and at the top of its sphere, as shares of the page's shadow |
| `--dots-pulse` / `--dots-pulse-dip` | 2s / 0.55 | Reduced motion: one breath, and how faint at its bottom |
| `--group-dots-size` | 1.6rem | A folding group's spot at the right of its heading (§8) |

## 6. Testing it

Headless Chrome through the project's helpers (`tools/page-check/lib.mjs`: `serveSite`, `launchChrome`, the DevTools client) against a fresh build at 420px. Taps are real (`Input.dispatchMouseEvent`). What to read, from the page: `TDCDots.state` (`busy`, `sets`, `playing`: each set's target, animation, where it plays (`at`: centre and radius) and whether `beside`), each `.tdc-dot`'s `getBoundingClientRect()` against its target, a target's `data-dots`, and that nothing is left marked afterwards (`[data-dots], [data-dots-load], [data-dots-calm]`). A promise resolved by hand holds the dots out as long as needed. `/sandbox/dots/` has a button for every failure in §3, each ending with a check that nothing is left marked.

**Checked 5 Dec at 420px:** a button tapped with a 2 s call: one set, its four dots round its middle with their shadows, gone after the call and nothing marked; the sandbox's switch flipped within 40 ms of the tap; four pool shots forced on the counter; page load (under the loading screen, which comes back while anything loads: no dots seen, everything faded in, nothing marked); every failure but the 20 s hang reported and all clear; reduced motion: no dots, the target breathing, `waiting` true; the picker: 53 cards, the loop playing at once, seven sets on screen at a steady 16.7 ms a frame; twelve main pages opened with no script error and nothing marked. **Not checked:** a phone, the real database.

**Checked 9 Dec, WebKit at 390, dark and light** (`tools/page-check/pages/dots-taps.mjs`, on the local copy, every call held 3 s in the page, 1.2 s on the match page): the Status card's loading part, the Co-ordinators search (beside), Add and a cross (inside), a director's score (beside the squares, before the number box), New Match's opponent search (beside), a frame given (on the score, not the info ring), Abandon frame (on More); a stepper's chevrons fading; nothing drawn stroke by stroke anywhere. **Not checked:** a phone.

**Checked 9 Dec again, WebKit at 390** (`dots-taps.mjs`, after every field's dots went on it): both searches, the dots inside the field; a score typed, on its number box; a square tapped, inside that square; Add and a cross inside them. **Not checked:** a drag across the squares (the dots move square to square, worked out, not played), a phone.

## 7. On the site

| Where | What gets the dots | How |
|---|---|---|
| Every switch, ring and three-way switch (`tdc-controls.js`, `serveChange`) | A switch's knob; a ring's ring | The knob slides and the icon simply appears at once (UV, 9 Dec: no icon draws itself stroke by stroke; a stepper's chevrons and the date's tools fade over `--icon-fade`); if the change saved (`TDC.writer`'s `writeSince`, else any call `TDCNet` saw start), `serve` until the save and the re-read are back, then it shows what the box holds. While the dots are on it the control is handed to the box the page draws again (`liveChecks`, `liveTris`), so its target stays on the page |
| Steppers, dates, pills, the slide (`serveAfter`, `serveHeld`) | The control | The number or choice shows at once; once the finger lets go, the dots for whatever that saved; `follow` finds the control the page draws again (`followField`) |
| Every tapped part (a document listener in `tdc-controls.js`) | The part tapped (`TDC.tapPart`: a button, link, tile, row or anything that takes a tap) | Only when its tap set a call going and nothing served the dots for it. Not a control's parts, the nav, one the page already served, `data-no-dots`, or one hidden by its own press |
| A tap that opens a card which then loads | The part of the card that is loading (UV, 9 Dec): the Status card's spot under the statuses (`.tdc-wait-spot`, `dots.css`) while it asks whether the tournament can be deleted | Gone when the read is back |
| A search | On the search field (`TDCParts.addBox`, the tournament page's, New Match's, the referee's) | From the moment the search is asked until its results are drawn |
| A director's score (a tournament match's card, a league fixture's) | **The square tapped or dragged to, or the number box typed into** (UV, 9 Dec: "let the dots show in the bar block that I just clicked on or dragged to"; "When I change numeric input, the dots should show there, not on the bar above") | One set for the card, moved to wherever the score was last changed (a drag takes it square to square), gone when the draft is back. The page notes the pointer's last place and the box last typed into (`scoreTouch`, `scoreSpot`, `scoreDots` in `competition.js`), since the squares save from their own handler |
| A folding group (`fold()`) | `TDC.groupDots`: a spot on the heading's + / – (UV, 29 Oct) | It grows at once; its contents fade in when open and whatever the opening set loading is back; the dots only while that call is out |
| `TDC.writer` (`{ dots: el, follow }`), `TDC.busy(el, work)` | The element | A save nobody claims within 30 ms goes to the part last tapped (`TDC.tapped()`, within 1.5 s and in the same card; if the page drew it again, the part now at the tap's place), else the focused element (§8) |
| The nav: the bell, account, reload (`nav.js`) | The button | Account and reload wait for the page to go (`LEAVE_MS`) |
| The league and tournament tab bars | The tab's pill | Only while the tab's load runs; none while the page's loading screen is up |
| The fixtures page | Its buttons; its heading and planner loading (`track`) | `follow` to the button drawn in place (Start becomes the card's arrow) |
| The match page | The thing tapped (UV, 9 Dec: "the dots move from its info ring to the thing tapped"): a frame given or a walkover, that side's score; who breaks, the yellow toggle (`line`); Abandon frame, More; refresh, both scores; Finish, Send the card (else both scores) | The score shows at once. The ring keeps its idle round only (a random animation from the loop in the ring's dot, `from: 'centre'`, `end: 'gather'`; pool alone until UV took the pool shots out of the loop, 9 Dec), stopped while any call is out (`docs/systems/matches.md`) |
| The pull down to reload (`pull-refresh.js`) | Its ring (`line`) | Every animation in turn while the finger pulls (`TDCDots.names`) |

**Quick input.** Each change shows at once and is its own save, queued (`TDC.writer`); each control gets its own dots, and they all go once the re-read is back.

**The view toggle on the league card** saves nothing, so no dots (it had a pretend 0.2 s until 5 Dec).

## 8. Never a loading message, and every control (28–29 Oct)

UV, said many times: no "Loading…", "Saving…", "Checking…", "Reading…" anywhere; **the dots are how the site shows that something is waiting on the network.** Since 5 Dec, a control's change itself is shown at once and the dots stand only for the network.

| | How the dots come instead |
|---|---|
| `TDC.busy(el, work, statusEl)` (`tdc.js`) | The dots on `el` for as long as the promise `work` takes: a handler that awaits anything before its call (a picture prepared before upload, the profile's multi-step saves), a native field, a form sent with Enter. Used on sign-in, reset, profile, push, league new and settings, new match, every staff page, the bracket's checks and swap picker, new tournament |
| `TDC.writer` | Prints no "What…" line. A save is shown by the control or button that made it (`writeSince` marks it claimed); one nobody claims within 30 ms gets the dots on the part last tapped, else the focused element, else the console says it had nothing to show it on |
| A section loading when opened | The Season tab's teams: the dots on the team (followed through the redraw by its id) until its players are drawn |
| The nav's list, the credits balance | The bell's row; the balance line keeps its height, blank, with the dots on it |
| Placeholders | The card's state line, the join page's heading, the board: empty until filled (the loading screen covers the first read) |

## 9a. The dive on the site (3 Nov, UV's item 12)

**The loading screen is the dive, in both motion modes; the dots stay on every button and call.** ~~With reduced motion the nav's icon dives in place of the dots~~: since 9 Dec (UV: the diver "will only be used for page loading overlay") the nav's icon stays still and the tapped thing breathes. UV, 3 Nov: "Replace the overlay loader with the diver everywhere, all the time"; "she is the reduced motion mode". The engine is `scripts/dive.js` (file map, the dive entry).

| | What |
|---|---|
| The drawing | Once per page, in `<template id="tdc-dive-art">` (`layout.html`). The screen and the nav each clone it, so a page carries the 27 KB once and every copy starts from rest |
| The screen | Back to front: the wordmark (`wordmark-dark.svg` / `-light.svg`, made by `tools/dive-svg/build.js` from the full logo without its scene) **centred on the screen, as wide as the scene** (UV, 3 Nov, after seeing it fitted to the screen: "way too big on some screens and too striking"; then: the portal, ladder and diver and the wordmark all **the screen's width ÷ 1.618**, for padding at the sides). `dive.js`'s `across` option (1 / 1.618 here) sizes the scene, still within its height limit and `maxDiver` (so a PC keeps it at 300px, not 890); it reports the scene's width after each layout (`onLayout`), and `loader.js` sets it as `--loader-wordmark-width`, times `--loader-wordmark` (1); never wider than the screen less 16px a side. Measured: 256px (scene and wordmark) at 420 × 860 (414 without the scrollbar), 219px at 360 × 900, 300px at 1440 × 900; the diver's stage over the whole screen (`frame: 'fit'`: the portal at the foot, she falls the screen's length); the still icon at the nav's spot, as before |
| When she dives | `loader.js`: after `GRACE` (150 ms), as the dots did, so an instant page shows her still; `stop()` when the page is ready, as the screen fades. **The fade does not wait for her** (Claude's, for UV to confirm): she goes through and falls in once more during the fade |
| No pause | UV, 3 Nov: the next drop starts the moment she is through the hole (`pause: 0`, the dive's default, so the sandbox too) |
| The ring | **Gone (UV, 3 Nov, the same day):** no breathing ring on the screen in either mode, so the element, its CSS and `--loader-size` / `--loader-stroke` (and their sandbox entries) went. The diver alone is the screen's loader |
| The nav's icon | `nav.js` puts a clone (`frame: 'logo'`, measured identical to the `<img>`: 184, 7, 46 × 46 at 420 with a scrollbar) in place of the two `<img>`, which stay in the HTML hidden. It never dives (UV, 9 Dec; until then it dived while anything waited with reduced motion, through `TDCDots.waiting`, which went) |
| `tdc-loader` | New in `loader.js`: the screen going, said on the document; the dots give anything still waiting under it its dots then, and the match page's tour waits for it |

**Checked 3 Nov** on a local build, headless Chrome at 420 × 860 and 1440 × 900, dark and light, signed out (no database): the screen's diver falls from above the top to the portal and the next drop starts at once (her top 794 → −339 between two 50 ms samples); the wordmark 388 × 828 at 420 (fitted), its rim arc clipped off; the nav: full motion, a call out, no dive; reduced motion, at rest for the first 60 ms, then diving, the tapped button breathing (`data-dots-calm`); the call back, through, in once more, rest; an instant call, no dive. `/sandbox/dive/` works with `dive.js` now from the layout. **Not checked:** a phone, a real slow page, the light theme's nav diver.

## 9. The loading screen (29 Oct, UV's items 10 and 11)

> **Since 3 Nov the screen is the dive (§9a)**: no ring and no dots on it. What follows is the screen itself: holds, ready, the hang.
>
> **Since 9 Dec it is for a page loading only** (UV: "The page loading overlay needs to come back (the diver). But will only be used for page loading overlay"). A hold made after it has gone does not bring it back, and there is no screen over a tab: `raise()` and `cover()` went, with the tab cover's CSS. The tapped thing's dots, or the tab's pill, show those waits. The tournament page and its TV page have it again (`hideLoader` taken off them; the sandboxes keep theirs).

UV: a loading screen on every page, gone only once the page has fully loaded, its data included; **Loader A**: the dots big in the middle of the screen, and the site icon exactly where the nav bar's sits, so the fade leaves the real one in the same spot. ~~The screen is opaque~~ **Since UV's second look (29 Oct) it is see-through with a strong blur** (`--loader-blur`, 24px): the page is there underneath, out of focus, and comes sharp as the screen fades.

**UV's second look (29 Oct): the screen shows wherever a section is still loading, and goes only once the page is present and populated.**

| | What changed |
|---|---|
| A tab opened later | ~~`TDCLoader.hold` made after the screen has gone **brings it back** (`raise()`)~~ ~~a screen over that tab only (5 Nov)~~ **Since 9 Dec (UV) no screen**: its pill's dots |
| A tab shown again | No screen: it is drawn already, and reads again in place with its changed text fading (item 13). league-nav holds only on a tab's first start (before, every showing held the network, which would now have raised the screen over a re-read) |
| Sections loading under the screen | Something tracked (`TDCDots.track`) that is back while the screen is up is shown at once (`underScreen()` in `dots.js`), not faded in over `--dots-reveal`: the fixtures planner was still fading in for a second after the screen had gone. Its fade is the screen's |
| A team opened on the Season tab | Not covered: it already stays empty with the dots on it until its players are in (§8, "nothing fades in before it is ready") |

Checked at 420px on the stand-in: the Fixtures tab tapped, the screen up within 60 ms, gone after its reads (3.1 s with 0.7 s calls), the planner whole at that moment; Season shown again, no screen. Every page opened with a watcher noting, at the moment the screen starts to fade, anything still hidden by the dots, busy, or reading "Loading…" / "Reading…": none, except the team card and the join page **with a match or league that was not found**, which leave their "Loading…" placeholder beside the error.

| Piece | Where | What |
|---|---|---|
| The screen | `layout.html`, first in `<body>` | There from the first paint, before any script. See-through, blurring the page by `--loader-blur` (opaque `--bg-base` until UV's second look), `z-index: 900`: over the nav (100), its menu and tray, under the dots (1000) and their error line (1001). It catches taps, so nothing under it can be pressed |
| The icon | `.tdc-loader-icon` (`loader.css`) | Placed with the nav logo's own tokens (`--nav-top`, `--nav-height`, `--nav-logo-height`, now shared with `nav.css`). Measured: 187, 7, 46 × 46 at 420px and 697, 7, 46 × 46 at 1440, identical to the nav's |
| How a page says it is ready | `TDCLoader.hold(promise, label)` | Every page's start block (the `async` block at the end of its script) is wrapped in it: 27 blocks in 26 scripts, the nav's own included. `TDCDots.track` holds what it tracks; `league-nav.js` holds the tab the page opens on and the tab bar. Held after the screen has gone, nothing shows but a failure, said as before |
| Ready | `loader.js` `ready()` | The page's `load` (styles, scripts, the icon), its fonts, every hold settled, the network quiet (`TDCNet.quiet()`: the nav's bell and picture, and pages with no start block, sign-in for one), the pictures on the page loaded (not lazy ones); again until nothing new is held; then two frames, so what was drawn is painted behind the screen |
| The end | `hide()` | The screen fades over `--loader-fade`, then is hidden for good, and says so (`tdc-loader`): anything served or tracked under it that is still waiting gets its dots then |

**A screen over one tab (UV, 5 Nov)** went on 9 Dec (above): `TDCLoader.cover`, `.tdc-loader-cover`, `.tdc-covered` and `.tdc-loader-view` are gone; `TDCLoader.covers(el)` is true only while the page's screen is up.

| | What happens |
|---|---|
| A page still not ready after 20 s (`HANG`) | Shown as it stands; "TDC (Error): the page was still loading after 20 s (waiting for Matches), so it is shown as it stands." on a line at the foot of the screen (the dots' error look) for 8 s, and in the console with `[Loader]`. It names the holds still out at that moment |
| A page's start block that throws | Reported the same way ("Matches could not finish loading…"), and the page is shown |
| A stranger sent to sign in (`TDC.requireSession`) | `TDCLoader.leaving()`: the screen stays up until the browser has gone, so the empty page never shows on the way |
| `loader.js` never runs (a broken or missing script) | `loader.css` drops the screen after 30 s by itself, so the page cannot be locked. The script stops that timer the moment it starts |
| The light while the screen is up **or the dots play** (30 Oct) | `page-light.js` holds the light where it is (`hold()`) and carries on from there once let go. **Since UV's second report the same day (the cream ring's dots on the match page crawled too) it holds whenever the dots are playing anywhere, on every page**: `TDCDots.playing` (the loop running; it stops whenever the dots are hidden). UV saw dots very slow on the match page, on a phone only: every move of the light (15 a second) repainted the stage's light-cast shadows and SVG filters, then the screen's 24px blur over all of it |

**Checked 29 Oct at 420px** against the stand-in (§6): every page (30 addresses, the league tabs and staff pages included) loads, the screen goes, no script error, nothing left marked by the dots, nothing wider than the screen. A hung call: shown at 20.1 s with the message. The league page opened on Fixtures: the screen went just after its last read (2.66 s with 0.5 s calls). Not checked against the real database or on a phone.
