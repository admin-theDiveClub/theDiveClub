# UI: the stylesheets, the shared look and its traps

How the look is built. The principles, the look in brief, the colours and our words are in `docs/how-we-design.md`; the parts a page is made of, with their code, in `docs/design/in-place-editing.md` §2; the words in `docs/wording.md`; the dots and the loading screen in `docs/systems/dots.md`. None of it is repeated here.
*Claude's* marks a choice UV has not ruled on.

## 1. How it is built

Every page and its files: `docs/systems/file-map.md`, the sandbox pages too. Sandbox pages are public once deployed and in no menu. Two things only true there: `/sandbox/neumorph/` keeps its own controls and light; the diver on `/sandbox/diver/` is drawn in two colours only (the page's and the site's green, each with one shade darker and one lighter), and the sculpt she was made from is CC BY, so a credit must stand somewhere when she is published.

### Styling

Loaded by `_includes/layout.html` in this order, each with `?v={{ build.version }}`. Later wins.

| File | What belongs in it |
|---|---|
| `variables.css` | **Tokens only**: colour, space, radius, font, shadow, timing. The design's are `--nm-*`, at its end |
| `global.css` | Element defaults, links, scrollbars, the page's background and edge |
| `nav.css` | The bar, the menu, the profile menu |
| `forms.css` | The components: buttons, fields, cards, tables, badges, status lines |
| `controls.css` | The custom controls built by `scripts/tdc-controls.js` |
| `status.css` | Switches, ticks and their icons (`scripts/ring-status.js`) |
| `dots.css`, `pull-refresh.css`, `loader.css` | The dots; the pull at the top; the loading screen |
| `footer.css` | The kept sandbox's copy of the old footer alone: the site has none |
| `design.css` | **The design**: how every shared component looks. After the components, before a page's own |
| `credits-card.css`, `pay.css`, `qr-scan.css`, `device-login.css`, `sign-in.css` | The cards that open over any page (`.cc`, `--cc-*`) |
| The page's `extraStyles` | `parts.css` (the shared parts), then one page or family each: `match.css`, `frame-card.css`, `league.css` (the team scorecard, the written rules, the bottom bar), `league-join.css` (the banner, `.lj-*`), `home.css`, `venue.css`, `player.css`, `shop.css`, `staff*.css` and the rest |

- **Every value in a page's stylesheet is a token.** If one is missing, add it to `variables.css`; never hard-code it. Literal on purpose: print rules and `.btn-google`; `board.css` has two still to move.
- A look used by a second page moves into a shared file.
- **Chosen by hand for each theme**: primary, on-primary, the two backgrounds and their blur, the two text colours, border, warning, error, owner, edited, their on-colours, the shadow, scrim and sunken strengths, the profile menu's foot, and the `--logo-*`, `--score-*` and `--dive-*` sets. The rest is worked out from those. Do not guess a value: UV sets them.
- The dark theme is the default; `data-theme="light"` is on `<html>` before the first paint (`prefs.js`). More palettes: asked for, not built.
- Front matter: `hideNav`, `hideLoader`, `extraStyles`. `<body data-controls="stepper select switch">` turns the controls on.

### The design

Everything is see-through and only shadows draw it.

| What | Rule |
|---|---|
| Shadows | Hard (`--nm-blur` 0), their distance from `--nm-depth`, their strength `--nm-shadow-alpha`. Nothing is lit opposite one, and nothing glows |
| Raised | What floats: pop-up cards, menus, the bars, the message pill (`--nm-card`, `--nm-raised`, `-small`, `-tiny`). What is level with the page casts nothing |
| Sunken | Everything pressable, panels, tracks, wells, filled buttons (`--nm-sunken`, `-small`, `-tiny`); a press goes half as far again (`--nm-pressed`) |
| The page's own card | `.tdc-card` sets the width only: no edge, no shadow. 10/12 of the screen from 992px; a phone on its side fills the screen clear of the notch. `/match/`, the home page and the owner's board don't use it |
| Field height | `--nm-field`: fields, buttons, tabs, numbers |
| Small controls | As tall as a card title's capitals (`--card-title-caps`): switches, ticks, a card's Back |
| Text | 16px for values and body, 0.85rem for what is secondary, no small capitals. Rushford Clean (display, a lighter copy: `tools/font-weight/`) and Selawik (body), self-hosted |
| Under a display heading | `--heading-gap` from its baseline to what follows, the heading trimmed to its capitals |
| Headings | `h1` and `h2` in a `.tdc-card` are centred with the line right under them; `h3` and below stay left |
| A heading over a group on a pop-up card | `TDCParts.heading`: grey, the display face, one size. A sentence said there ("Who's here · 5 of 8") stays in the body face |
| Rounded corners | Large raised surfaces are `--nm-radius`, squircles where the browser draws them |

**Rounded rectangles; only a button is a pill**, and buttons are cards now, so nothing is.

| Radius | For |
|---|---|
| `--radius-sm` | Buttons, switches, badges, chips, a tick's well |
| `--radius-md` | The thumb that slides in a row of tabs |
| `--radius-lg` | A row of choices or tabs, the message pill, a bar at the foot |
| `--radius-badge` | A rating |

Still round: a player's picture, icon buttons, dots, the verified and paid ticks, sliders.

**Buttons are connector cards.** A 1px grey edge (`--btn-edge`), small corners (`--btn-radius`), see-through, the press a tint (`--btn-press`). One with a colour is filled with it and set in, its words in the colour that reads on it (`--color-on-primary`, `-on-warning`, `-on-error`): the main act green, danger red, Open the match page its state's colour. Greyed while it cannot act. Set once in `design.css`, Buttons; **a new filled button joins the inner-shadow list there** (the footer's are in `footer.css`, the match page's in `match.css`).

**Chosen** is filled green; a card that only holds a setting is lit by its line instead (`in-place-editing.md` §2, "Rule tree").

### State colours

Yellow alive, green complete, grey not yet or cancelled, red wrong or dangerous, blue a score somebody else changed; no orange. The table is in `docs/how-we-design.md` §2. In code:

| Token | Says |
|---|---|
| `--color-warning` | A match being played, an event open, ready or running, what waits on you, Paid |
| `--color-primary` | Finished, signed, agreed, verified, confirmed; success messages |
| `--text-muted` | Not started, not open, cancelled |
| `--color-error` | Abandoned, disputed, an error, danger, every cross that takes something away |
| `--color-edited` | A discrepancy on a signed card, and only that |
| `--color-team`, `--color-owner` | A team's name; the owner's marks |

An event's colour comes from `TDCParts.eventState`, never worked out on a page. A new state takes one of these.

### Names, dates and money

- **A person**: `TDCParts.person` or `face`, never by hand (`docs/systems/players.md`, "A person's picture and name"). **A surname is lighter (400)** wherever a full name shows: `TDC.fullName(full, surname)`, `TDC.fullNameOf(first, last)`. A display name is never split.
- **Team names on one line.** A name is never broken inside a word: too long, it runs sideways and back, fading at both edges (still at "…" with less motion): `TDC.runName(el, name)`, `.tdc-run`. On the team scorecard's banner and result it wraps at spaces instead, a single long word running by itself: `TDC.runWords`, `.tdc-wrap`.
- **Banner headings** and team names in the display face are no bigger than 1.15rem. One already smaller is never enlarged.
- **Dates** by `TDC.when`, the same on every phone: `near` (Today 19:00, Tomorrow 19:00, Thu 19:00 within a week, else 17 Dec), `day` (Thu 17 Dec), `full` (Thursday, 17 December 2026), `date` (17 Dec), `ago` (Just now, 7 min ago, An hour ago, Yesterday, 3 days ago, then the date). The year only where it is not this one, but always in full.
- **Money** by `TDC.rand(cents)`: R50, R12.50.
- **The cross that takes something away**: `TDCParts.cross(label, on)`, red everywhere but on a card filled with a colour, where it is the card's words' colour.

### Pictures

- A picture somebody chose, and the initials or icon in its place, is **set into the page**: the shadow falls over it, lighter than the page's and moving half as far (`--nm-pic-sunken`, `-small`, `--pic-shade-strength`). It is drawn on an `::after`, as an inset `box-shadow` would be under an `<img>`. The boxes are a list in `design.css`; **a new picture box joins it**.
- Shape: a player a circle, a team a hexagon (`TDC.teamPic`), a league a shield (`TDC.leaguePic`), a tournament `TDC.tournamentPic`. With no picture the shape holds its icon. Their shade is an `<svg class="tdc-shade">` moved by the light (`--shade-move`, `--shade-blur`, both less for a small picture). Many on a page cost battery.
- **Trap:** a rule on `svg` inside a picture box resizes that shade too and draws its edge across the picture; exclude `.tdc-shade`.
- **A venue's picture** stands before its name wherever a venue is shown, the text's height, or the map pin without one: `TDC.venueMark(v)` from `v.picture_path`, which every venue list from the database carries (`venue_picture_path` in the shop), in `TDC.venueLink` and `TDC.venueTags(list)`. Clipped to rounded corners, no line and no shadow, its size unchanged; the picture is clipped, not its box, so a wide logo is rounded too. One list in `design.css` ("A club's picture"). A `<select>`'s options stay text.
- **A player's picture opens their profile**, wherever it is shown: mark it with `TDC.profilePic(el, playerId)`, never wrap it in a link, as it often sits inside something tappable; one listener on the document takes the tap first. Not your own in the nav (it opens the profile menu), the large photo on a profile (it grows), the walkover buttons, entrants you drag, or a row whose tap opens the person's card.

### Banners

- **The pool-table banner**: a top banner marked `data-banner-table` has the site's table as its edge, balls rolling over its text, still with less motion. It loads `pool-sim.js`, `sport-icons.js`, `pool-table.js`, `sport-icons.css` and `pool-table.css`. Not for a section that holds a form.
- The pockets' outer edges line up with the card's content, the gap above equals the gap at its sides, and what follows is measured from the pockets as drawn (`--banner-out-z`); `pool-table.js` does all three. What follows a banner has no top margin of its own.
- **Trap:** the table lies down when its banner is wider than tall, but never turns while the banner is near square: the room its pockets take changes how the words wrap, so it would turn back and forth for ever.
- Other `.jumbo` banners have inset shadows and a green line just inside the edge (`league.css`).
- **A banner's details start folded**, under an arrow below the names (`.cj-more`). The page never opens one by itself.
- A table's outline and markings are as thick as a card's line.
- **Every table plays by one script** (`pool-sim.js`). A shot is chosen for the line it leaves to a pocket for the next one, never for a spot. A double is played only when no straight pot is easy (none on, or all cut thinner than `P.hardCut`).

### Controls

`tdc-controls.js` builds each round the real element, so a page reads `.value` and hears `change` as usual. `data-control="none"` keeps one native. Nothing inside a table is taken unless its `data-control` is written out.

| Control | How it behaves |
|---|---|
| Field | Words over one grey line; the line turns green on hover and while typing |
| Drop-down (`<select>`) | A window on its words over a grey line that opens by pushing down what is under it. The choice at the right of its label, or at the left without one; options grey, the chosen one green; the list stays inside the screen, its words wrapping if they must |
| Filter | `.drop-joined`: the grey label, then the choice, in one small pill |
| Number | A stepper on its side: an arrow at its limit is hidden with its room kept. Tap the number to type (letters refused, Enter or leaving keeps it, pulled into range, Escape undoes); hold an arrow to repeat; the number rolls |
| Date | The browser's own field over a grey line |
| Switch (checkbox) | A solid knob; on, the track fills green behind it; its icon is a tick or nothing, or `data-icon-on` / `data-icon-off` |
| Tick (`data-control="ring"`) | A tick in a sunken well, for a tick against a person or a thing |
| Three-way switch (`data-control="tri"`) | On a `<select>` of three options or more; the middle is the one with an empty value. A tap takes the nearest stop, the chosen one again goes to the middle. `data-tone="warning"` colours it, `data-icon` and `data-icons` set the knob's icons, `data-letter` writes a letter in place of a stop's dot, `data-accept` puts a blue tick on the middle. Stops added or taken away open from the middle, so the rest stay put |
| Slide to confirm (`data-control="slide"`) | On a range, with `data-label` and `data-tone`: dragged to the end it fires, let go early it springs back. Only the match page's undo |
| Tabs | `.league-nav-track`, `.cp-views` or `.install-seg`: one thumb slides to the chosen one. A new selector uses one of the three |
| Fold (`details.set-group`) | A heading with the arrow after its words; it grows, then its contents fade in once they are ready |

- **A button that only chooses, with no wait, carries `data-no-dots`**, or the pressed-button dots fade it and it reads as disabled.
- **Icons** have no ring round them and never draw themselves in. A line is as heavy as `--icon-line` at any size. Adding one: `ICONS` in `ring-status.js`, outlines in a 100 by 100 box, four strokes at most.
- **Quick input is never turned away.** Every save goes into one queue and runs in order (`TDC.queued`, `TDC.writer`); the page is read again once, after the last. A failed save does not stop the rest. A big act passes `{ single: true }` (or a key), so a double tap does it once.
- **Only the control touched moves** when a page redraws; one somebody else changed glides into place, and text a re-read changed fades: mark it `data-live="<key>"` (never a clock), then `const snap = TDC.liveSnapshot(root); draw(); TDC.liveFade(root, snap);`, not on the first draw. Fields that come and go fade.
- **Never a loading message**: the dots are how the site says it is waiting. A handler's work goes through `TDC.busy(el, promise, statusEl)`, a section through `TDCDots.track`, a page's start through `TDCLoader.hold(promise, AREA)`.
- Status messages (`TDC.status`) sit in a sunken slot.
- **Scrollbars** are a grey thumb and nothing else. **What scrolls sideways fades at the edge** with more to come: `.table-scroll`, or `.scroll-x`.
- **Links are underlined.** One drawn as something else (a button, a card, an icon) sets `text-decoration: none` or joins the list in `global.css`.
- **Pull down at the top to reload**: every page, every phone, the site's own (`pull-refresh.js`), not the browser's. The page follows the finger and the dots play in the gap; past the mark, letting go reloads (`TDC.freshReload`, as the menu's Reload). **A new control that drags downwards sets `touch-action` or `data-pull="off"`.** A floating panel that shuts on scroll also takes `data-scroll-hold`.
- **Nothing leaves its card, and no card leaves its container**: what does not fit scrolls inside. A new kind of card joins the list at the end of `design.css`; `.tdc-card` is left out, as sticky headers need it not to scroll.
- **Long lists**: one sunken panel with hairlines between the rows, as every shadow is drawn again when the light moves.
- People with controls on a phone: the person on one line, the controls wrapping whole under them; never a table of columns.

### Cards over the page

The card and its behaviour are in `in-place-editing.md` §2, "Pop-up card". Building one:

- Always `TDC.cardOpen`, `cardClose`, `cardTurn`, `cardResize`, never `showModal()` or `close()` (only `pay.js` does, to step under PayFast's pop-up). Its `<dialog>` stands outside `.tdc-card`, whose button styles would reach its bar.
- Its top never passes the nav bar's foot (`--cc-room`). Its bar is pinned on a strip of the card's ground that ends short of the title (`--cc-strip`), as iPhones draw the display face above its line. Content ends `--safe-bottom` above the screen's foot.
- With the keyboard up, iOS slides the page but not a fixed card: `keepCardsInSight` follows what is in sight into `--vv-top` and `--vv-bottom`, with `has-keyboard` on the root.

### Motion

- Anything that moves or glows does it on its own layer, by `transform`, `opacity` or `outline-color`. **Never a transition on a shadow holding a `--nm-*` value**: the light writes it many times a second and restarts it.
- When a choice replaces content, the old fades out and the new in (`--control-reveal`).
- **Less motion** is the profile menu's toggle, else the device's setting: read `data-motion` ("reduce", "full" or absent) as well as `prefers-reduced-motion`.

### The light

`scripts/page-light.js`, in `<head>`. The light circles the screen just outside it, never inside, and every shadow falls straight away from it. `/match/` alone keeps an older light that drifts above the top (`--page-glow-drift-*`, `--page-inset-lean`). There is no glow on either.

- It writes `--page-shadow-x` and `-y` on `<html>`. **Each write restyles the whole page**, so it slows down on a full one (`SHARE`), and anything new that casts a shadow adds to the cost.
- It steps by a sixteenth of a screen pixel. Rounded to whole pixels, the shadows stand still and then jump.
- **Never save that cost with bigger steps.** It moves a sixteenth of a screen pixel at a time (a quarter on `/match/`): whole pixels jumped and tenths of a CSS pixel shimmered, and UV saw both.
- It holds while a finger is down and just after a scroll, rests once nobody has touched the page for 30 seconds, stops while hidden and under less motion, and carries on across pages (`sessionStorage`). `window.TDCLightHeld` holds it for a page with a light of its own.
- **The page set into the screen**: `body::after`, a hard inset shadow at the edges nearest the light (`--page-inset-*`). A new full-screen background at `z-index: -1` must come before it, or it is hidden.

**The site's other battery measures**
- Less motion comes on by itself while Android saves data or is on 20% battery or less and not charging (the 20% is *Claude's*); a choice on the toggle always wins. iPhones never say.
- Live pages let go of their connection while hidden and read again when shown; not the match page, which could miss a frame scored elsewhere.
- **A new page with a timer or an animation of its own** stops it while hidden and after a while untouched.
- **An animation also stops when it is scrolled out of view or its window loses focus**: ask `TDCPrefs.awake`, and hear it change with `TDCPrefs.onAwake(fn)`. A screen nobody touches (a TV) opts out, as `data-awake` does for the pool table.

### The nav bar

- The menu button, the logo centred (it goes Home), the offline tag, the account. The **menu**: Notifications (its list unfolds; the pip on its icon and on the menu button is a dot, not a count, as counting would read the whole list on every page), then the links in groups, each under the cards' grey heading with a line between (UV, 17 Dec: "we are not only offering cuesports"; `_data/navLinks.json`): Home; **Sports**, the home page's five drawings in a row, each with its name under it in small ordinary text (`sport-icons.js`, fetched the first time the menu opens), each opening the home page with its sport filling the screen (`/?sport=<key>`, `home.js`); **Play**: My Matches, Leagues and Tournaments, Book a table or court and Coaching and training (faint, no page yet), Scan a code; **Community**: Players, Affiliate Clubs; **The Dive Club**: Shop, About, Contact us; **App**, shown only when one of its rows is: How to score (match page), Get the app (a phone's browser), Reload (installed only). Every row's ring icon is named in the data file. At its foot, under a line, Instagram, Facebook and WhatsApp round and filled green (no TikTok, UV 17 Dec), then Privacy, Terms, Refunds and Delivery small and grey. Their addresses are written in `nav.html`, the same as the club's venue record. **There is no footer** (UV, 17 Dec): what it held that the menu had not is here.
- It slides away after a long scroll down and comes back after one up, at the top, or by tabbing into it. Only the match page hides it by itself (`data-nav-auto`).
- **Everything that clears the bar uses `--nav-total`, never 60px**: the bar reaches up behind the notch, and in the home-screen app on an iPhone held upright it is taller still (`--ios-edge-blur`), as iOS blurs a strip under the clock whatever is drawn there.
- **The status bar is the page's background.** `--bg-base` is copied by hand into `theme-color` (`layout.html`, `prefs.js`), the manifest and the forwarding pages with their own `<head>`; change it in all of them. In the light theme iOS is asked for dark status-bar text, which takes effect at the app's next launch (not confirmed on an iPhone).

### The profile menu

Signed in, the account button opens a panel from the right (`nav.html`, `nav.js`, `prefs.js`); signed out, the sign-in card. One of the two menus at a time; an outside tap, Escape or the bar sliding away shuts it. On a phone it fills the screen and is solid.

1. **The player**: picture and names, which open the Account card (`TDCAccount.open()`); the green player icon at the right opens your own profile. Under it your credits, a pill a venue that sells them ("120 credits, Add"), opening the Add credits card.
2. **What you're in**, then **your people**. Matches, Leagues and Tournaments still going, at most 5 each with All › to the full list, each opening where that list would: its state's colour, a line under the name, a score, or a yellow badge when it waits on you ("Needs you", "Confirm you are playing"); in nothing at all, three rows to start or find something. Then Played recently and Play most often, 5 opponents each with a green tick by those you follow, which only you see. From `tdc_my_active` and `tdc_my_people`, read each time it opens and never otherwise.
	- Both lists are opponents only, and Play most often counts finished frames, not matches: one night against somebody can be several frames. Walkovers are left out (*Claude's*).
3. **Two switches**: dark or light, full or less motion. Kept on the device (`tdc.theme`, `tdc.motion`).

A balance shows only here, in the checkout and on your own cards, never on a page you would show others. A new place listens for `tdc:credits-changed`. Log out is on the Account card, under Where you're signed in; Staff is in no menu, only at `/staff/`.

### The logo

Every live page shows a logo as an `<img>`, so it draws the colours in its file; `--logo-*` does nothing there. Each is placed twice, the dark file `.for-dark` and the light `.for-light`, and `global.css` hides one. Inside an SVG `<use>` that rule does not reach: the image's `display` reads a property the theme flips. The bar and the loading screen use the icon, not the full logo. Home has `logo-primary-dark.svg` and `-light`, the bar `icon-primary.svg` and `logo-mark-light.svg`. UV wants the logo inline, so its values can change and move: Not built.

### The shop, the cart and orders

`/shop/` is described in `docs/systems/shop.md`. Its look: categories as cards, two across on a phone (an odd one first, full width), a card opening its list and then the product, in one sheet; what is in the cart a filled green pill; the cart bar fixed at the foot, the page padded so it covers nothing. The order card has four bars lit green as it moves on, paid green and still to pay yellow; staff see three columns of cards, tabs below 48rem, a ready order with a yellow line and a new one flashing green. **Every QR code** is drawn by `TDCCredits.qrSvg` in the site's look (round dots, `--qr-ink` on `--qr-paper`, the theme's icon in the middle). A Ways to pay button outside the credits card needs its reset (`.cc-way`), or it draws as a white browser button.

### On the team scorecard

How it works is in `docs/systems/leagues.md` and `matches.md`. Its layout: sessions two to a row from 992px; Head to head the default view, the choice kept on the device (`tdc.card.playerView`); a reserve in somebody's place wears a Reserve badge, never an asterisk; a discrepancy is blue and nothing else is; tapping a player's name opens the phone's own list of reserves over the seat; the signature form's two sides share their rows, so the lines stay level.

---

## 2. Known UI problems and wanted work

What is being worked on is in `docs/STATUS.md`. Here, what a page will meet.

| | |
|---|---|
| **Make it work on a PC** | UV uses one. Pages stretch to 10/12 of the screen, but long ones are still a phone's single column; they want columns. Designed for a phone first, not instead |
| My Matches and the menus are not live | Read once on opening; the profile menu each time it opens |
| `.list-row-actions` cannot wrap | Two or three controls beside text squeeze the text to nothing at 420px. Put them in a `.btn-row` inside `.list-row-main` |
| `league.css` is mostly old | Much of it styles league pages that are gone; check a class is drawn before copying it |
| `resources/branding/hero.jpg` is empty | Nothing uses it |
| **The installed app after the keyboard** | iOS can go on sizing the page as if it were open. `prefs.js` makes iOS measure again, only when a typed field gives up focus, as doing it more often reset every scrolled box. Only a phone can confirm it |

---

## 3. Things that will cost you time if you do not know them

**Layout and CSS**
- **The service worker caches hard**, and `_site/` can be far behind `src/`. When UV says a change has not appeared, suspect both first.
- **A flex item with `min-width: 0` can collapse to nothing.** Where something must never vanish, use a grid with explicit tracks. A fixed-width column of actions beside text is the shape to distrust.
- **Every `<button>` inside a `.tdc-card` is full width, in capitals, with a margin under it** (`forms.css`), and that beats a single class whichever file loads last. A small button there is written `.tdc-card .<class>` and undoes the width, padding and margin itself.
- **The display font sits right by itself** (UV, 17 Dec). Its line is in the font file (`tools/font-weight/`): as much room above the capitals as below the baseline, so in every browser, Safari too, the capitals are in the middle of any line, and nothing has to make up for it. Its own line is 1.32 of the size; give a rule that height, or the body's taller line is inherited. Trimmed to its capitals (`text-box`), the gaps round it are exactly the gaps set; the trim does nothing on a grid or flex box. It has one weight; a browser never thickens it.
- **A panel hung off a blurred one** blurs only that panel, not the page. Put the blur on a `::before` behind it, as the nav bar does.
- **A menu dropped from a button mid-bar hangs off the screen** on a phone; fix it to the viewport.
- **An image file is never handed to CSS through a variable.** The light restyles the page all the time, and Safari fetches a `url()` that came through `var()` again each time, drawing nothing for a frame. A `data:` image is fine.
- **`font: inherit` on a button** also drops its `font-style` and `color`.
- **`<summary>` and button labels are upper-cased by CSS**, and `innerText` comes back in capitals: compare without case.
- **A transition switched off by removing a class** must say `transition-property: none` in the base rule, or it falls back to `all`.
- **A size container (`container-type: size`) must not take its height from its own `min-height`.** Chrome then measures it 0 to its contents, and anything sized in `cqh` draws at 0px. Put the least height on the grid's tracks instead (`.mv-new .mg-sq-scores`, the match page's score cards).
- **A press can end on a different element** from the one it started on, as a page redraws under the finger. Listen for the release on `window`, and test by releasing on the new element.

**Drawing**
- **An SVG's line** is not drawn on whole pixels; a border is. One between two pixels smears and dims. `sport-icons.js` ("Sharp lines") moves each onto whole pixels. A layer over the home page's drawings needs `will-change: transform` or Chrome blurs it all.
- **Inkscape's ids are generic**; the meaningful names are `inkscape:label` (`sha_*`, `col_m_*`, `col_l_*`, `blu_*`, `gra_m_all`). A bigger blur needs a bigger filter region, or its edge is clipped.

**Settings and scripts**
- **`TDCMatchDef` (`scripts/match-settings.js`) is the one place a match setting is defined**; adding one is one edit there. Build a group's controls with `TDCMatchDef.layout(defs, make)`, never `defs.map(make)`, or its rows and lines are lost. `LEAGUE_DEFAULT_RULES` there is what a team night starts from; `LEAGUE_GROUPS` a group only a league's settings show. `match-settings.js` loads before the match scripts.

**Checking**
- Render the page; don't reason about it. Phone first, at 420px, then 1280px.
- **A headless window is never as narrow as it says**: "420" is laid out at 490 to 500 and cropped. Emulate the width (`Emulation.setDeviceMetricsOverride`).
- **`--virtual-time-budget` freezes animations part-way**, which looks like a bug. Drive the browser on a real clock.
- To test a screen at 125%, start Chrome with `--force-device-scale-factor`; an emulated scale shows a blur that is not there.

---

## 4. Open UI questions UV has not answered

Those about approving and rejecting a result are in `docs/STATUS.md`. One here:

- The logo gradient's middle stop: 0.62 in the brief, 0.6056 in the file. Which is right?
