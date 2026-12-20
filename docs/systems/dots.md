# The dots, and the loading screen

How the site shows that something is waiting on the network: the dots on what was tapped, and the diver's screen while a page loads.

## What's true now

- **Every input reacts first, then saves.** A switch moves, a score shows, a tick appears the moment it is tapped, so the player can carry on. The dots only say that the network is still being asked.
- **Three or four dots play on the thing that was tapped, while its call is out**, and are gone when it is back. Inside its edges: a button, a field, a search, a stepper, the square of a score that was tapped. On a switch, its knob. On a part of a card that is loading, that part.
- **No call, no dots.** A change that saves nothing shows, and that is all.
- **Nothing is dimmed or blocked while it waits**; it can be used again at once.
- **On a pop-up card, the dots play at the card's top right as well**, for as long as anything on it waits.
- **Never a loading message.** No "Loading…", "Saving…", "Checking…" anywhere (UV, repeated): the dots are how the site says it.
- **Only dots.** No trails, glow, blur or drawn shapes. Each casts the site's hard shadow, and one nearer the front of its sphere is bigger and brighter. No icon draws itself in: it appears.
- **The loading screen is for a page opening, and nothing else.** See-through and blurred, the diver falling through it, gone once the page and its data are in. On a page with a large load (championship, event) it goes as the page begins to fill, and what still loads has its dots (UV, 20 Dec). It never comes back, and never covers a tab. Its site icon goes home.
- **Less motion** (the phone's setting, or the profile menu's): no dots; the tapped thing breathes instead. The loading screen still dives.
- **Never silent.** A call with no answer after 20 seconds, or any failure, says "TDC (Error): …" on the page and in the console.

| To do this | Use |
|---|---|
| Show a save made with the page's writer | Nothing: `TDC.writer` does it |
| Show any other wait | `TDC.busy(el, promise, statusEl)` |
| Keep a tap that waits on nothing free of dots | `data-no-dots` |
| Hold the loading screen until a page is ready | Wrap its start block in `TDCLoader.hold(promise, label)` |
| Let it go once the page has drawn | `TDCLoader.shown()` |
| Show a section of the page still loading | `TDC.busy(TDC.sectionDots(section), promise, statusEl)` |
| Add or switch off an animation | `scripts/dots-scenes.js` (§4) |

Claude's, for UV to overturn: each target has its own dots; pool balls drawn about twice their real size; the loading screen's fade doesn't wait for the diver.

## 1. What it is

Above. The reasons: the tapped thing has already shown its change, so nothing needs to be traced or held back; and the player looks at what they touched, so that is where the wait is shown.

## 2. Files

| File | Job |
|---|---|
| `scripts/dots.js` (`TDCDots`) | The engine. Its header lists every option |
| `scripts/dots-scenes.js` (`TDCDotScenes`) | The animations |
| `stylesheets/dots.css` | The layer, the dots, the breath, the error line |
| `scripts/tdc.js` | `TDC.writer`, `TDC.busy`, `TDC.tapped`, `TDC.tapPart`, `TDC.groupDots` |
| `scripts/tdc-controls.js` | The controls, and the listener that serves any other tap |
| `scripts/loader.js` (`TDCLoader`), `stylesheets/loader.css` | The loading screen (§9) |
| `scripts/dive.js` (`TDCDive`) | The diver (§9a) |
| `/sandbox/dots/` | Real controls on a pretend network: any animation on repeat, motion, page load, every failure |
| `/sandbox/animations/` | The picker: every animation in its own card. Ticks are kept in the browser; Copy the list hands them to Claude |
| `/sandbox/loop/` | Every animation the site picks among, with its number, as on a button. Where UV chooses |

## 3. How it works

**`TDCDots.serve(el, promise, opts)`** for a tap; **`TDCDots.track(el, promise, opts)`** for something loading with the page, which stays hidden until it is back (UV: nothing fades in before it is ready). Today only the sandbox uses `track`. Both return the promise. A target already served waits for every call. `opts.reveal` runs when a call settles, either way, to put back what the database holds.

**Where they play: the ring**, measured every frame, so scrolling or a layout change never strands them.

| Target | Its ring |
|---|---|
| A switch or three-way switch | Its knob, followed as it slides |
| Something holding a ring icon | That ring |
| `line: true` (a ring drawn by its own border: the match page's info ring, the pull's ring) | The middle of the border |
| Anything else | Inside its edges: its shorter side, centred |

- **A target redrawn by the page** is found again by `opts.follow`; one that has left keeps its last place.
- **In a pop-up card the dots are drawn inside the card.** Trap: a card is a modal dialog in the browser's top layer, so the page's own layer is hidden behind it.
- **Colour:** the line they play on; on anything filled, the colour of its words (*Claude's*), as the filled colour would hide them.
- **Life of a target:** `data-dots="busy"` while a call is out, `"revealing"` while the dots leave, then nothing. The match page's idle ring reads these (`matches.md`).
- **Which animation:** one forced, then one the call names, then one at random, never the one just played.
- **Less motion** is the phone's setting unless the root says `data-motion="reduce"` or `"full"` (the profile menu, the sandbox), followed live.
- **An idle page costs nothing**: one loop drives every set and stops when there are none.
- **While any dots play, or the loading screen is up, the page's light holds still** (`TDCDots.playing`, `page-light.js`): each move of the light repaints shadows, which made the dots crawl on a phone.

**Failures**, each in the console with `[Dots]` and as "TDC (Error): …" on the page's status line, or at the foot of the screen for 6 seconds:

| Failure | What happens |
|---|---|
| No answer after 20 s (or `opts.timeout`) | Reported; the dots go. An answer coming later still runs its `reveal` |
| Served when not on the page | Reported; its `reveal` still runs |
| A `reveal` that throws | Reported; the dots still go |
| An animation that throws | Reported; left out for the rest of the page, and another plays |
| A target removed while it waits | Not a failure: its dots stay where it was until the call is back |
| The engine throws | Reported, every set hidden; the next tap starts afresh |
| The call itself fails | Not the dots' failure: they go, and the page says why |

## 4. The animations

**53 in the file, 16 in the loop** (UV's choice): Over and under, Tilt, Spiral, Burst, Binary, Moons, Atom, Spinning ball, Fireflies, Arcs, Brownian motion, Polar satellites, Meridians, Orbiting rings, Break in the ring, Swarm. The rest, every pool shot among them, are in the `OFF` list at the file's foot: still playable by name.

- **One entry each:** `{ id, name, cat, note, show, loop | fade, weight, off, run(p, R, n) }`. `run` returns up to four dots on the ring's scale: place, depth, height (its shadow), size, opacity, squash and turn. Nothing else can be drawn.
- A `loop` scene ends where it began; a `fade` scene fades in and out and is drawn afresh each round.
- **A new one must keep** every dot within its ring, and no two resting on the same spot.
- The pool shots (`pool`) are played on a small physics model (`simulate`) on a table seen at a slant and never drawn.

## 5. Tokens

Every size and time is a `--dots-*` token in `variables.css`, set from the main sandbox's Dots group.

| Token | What |
|---|---|
| `--dots-size`, `-min`, `-max` | A dot, as a share of its ring, and its limits |
| `--dots-in`, `--dots-out` | Appearing and leaving. Other stylesheets use them for the same moments |
| `--dots-shadow-near`, `-far` | A dot's shadow on the page, and at the top of its sphere |
| `--dots-pulse`, `-dip` | Less motion: one breath |
| `--card-dots-size`, `--group-dots-size` | The spot at a card's top right; a folding group's, on its + / – |

`--dots-beside` (dots beside a target) is asked for by nothing.

## 6. Testing it

`tools/page-check/pages/dots-taps.mjs` drives the taps that wait. From a page: `TDCDots.state` (what is playing, on what, where), and afterwards nothing may be left marked: `[data-dots], [data-dots-load], [data-dots-calm]`. A promise settled by hand holds the dots out as long as needed.

## 7. On the site

| Where | What gets the dots |
|---|---|
| A switch or ring | Its knob, or its ring |
| A stepper, date, pill, slide | The control, once the finger lets go and only if it saved |
| Any other tapped part | The part, when its tap set a call going and nothing else served it. One listener does this for every page. Not the nav, `data-no-dots`, or a part hidden by its own press |
| A save nobody claims (`TDC.writer`) | What was tapped in the last 1.5 seconds, in the same card, else the focused field; with neither, the console says so |
| A search | Its field, until the results are drawn |
| A director's score | The square tapped or dragged to, or the number box typed into (`scoreTouch`, `scoreSpot` in `competition.js`) |
| A card that is still reading something | The part that waits (`.tdc-wait-spot`): the Status card while it asks whether the tournament may be deleted |
| A section still loading once the loading screen has gone | Inside its top right (`TDC.sectionDots`): an event's players while their ratings come in |
| A folding group | Its + / –, only while opening it loads something |
| The bell, the account, reload | The button, until the page goes |
| The match page | What was tapped: the side's score for a frame or a walkover, who breaks, the buttons. The info ring keeps its own idle round, resting while any call is out (`matches.md`) |
| The pull down to reload (`pull-refresh.js`) | Its ring, each animation in turn while the finger pulls |

**Quick taps:** each change shows at once and is its own save, queued; each control has its own dots, and they go together once the page has read again.

## 8. Never a loading message

A handler that waits before its call (a picture prepared, several saves, a form sent with Enter) gives its button to `TDC.busy`. A section, a line or a heading still waiting stays blank, at its own height, with the dots on it. A control hidden by its own press has nowhere for dots, so none show.

## 9. The loading screen

On every page, from the first paint (`layout.html`, first in `<body>`): over the page and the nav, catching taps, blurring what is under it. The site icon sits exactly where the nav's does, so the fade leaves the real one in its place, and like the nav's it goes home (UV, 20 Dec): the one thing on the screen a tap reaches. `hideLoader: true` in a page's front matter leaves it off (some sandbox pages).

**Ready means, in order:** the page's files; its fonts; every `TDCLoader.hold` settled; the network quiet; its pictures (not lazy ones); again until nothing new is held; then two frames. **A new page wraps its start block in `TDCLoader.hold((async () => { … })(), AREA)`**, and anything else it must wait for in another.

**Or the page says it has drawn**, whichever is first: `TDCLoader.shown()`, then its fonts and two frames. UV (20 Dec): on a page with a large load "the loader should disappear when the page begins to populate", rather than hide it filling in. The championship page calls it once it has drawn; an event's (`competition.js`) once its banner is up, its ratings then coming in under `TDC.sectionDots`. Holds still out carry on, and their failures are still said. Every other page waits for ready.

| | What happens |
|---|---|
| Not ready after 20 s | Shown as it stands, and a line says what it was waiting for |
| A start block that throws | Said the same way, and the page shown |
| Sent to sign in (`TDCLoader.leaving()`) | The screen stays until the browser has gone, so the empty page never shows |
| `loader.js` never runs | The stylesheet drops the screen after 30 s, so the page can't be locked |
| Something held after the screen has gone | No screen: its own dots show it |
| Something loading under the screen | No dots, and shown at once. If it is still waiting when the screen goes (the `tdc-loader` event, which the guide and the match page also wait for), it gets its dots then |

## 9a. The dive

- **The diver is the loading screen's only motion, with or without less motion** (UV: "she is the reduced motion mode"). No ring, no dots.
- Back to front: the wordmark, centred; the diver, falling the screen's length into the portal at its foot, again and again with no pause. **Scene and wordmark are both the screen's width ÷ 1.618** (UV, for padding at the sides), within a height limit on a computer.
- She starts after 150 ms, so an instant page shows her still. The fade doesn't wait for her (*Claude's*, for UV to confirm).
- The drawing is once in each page, in `<template id="tdc-dive-art">` (`layout.html`); the screen and the nav's icon each clone it. The nav's icon never dives.
- The wordmark's files are made by `tools/dive-svg/build.js`.
