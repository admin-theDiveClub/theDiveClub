# Editing in place: how the site manages things

**Settled 4 Dec 2026 (UV).** The way every page is now designed and edited. It is being worked out on Create Event's sandbox, `/sandbox/manage/create/`, which becomes the tournament's own page; leagues and matches follow. UV, 4 Dec: "I think this is a big upgrade on how we did it before", and asked for it to be written down so every new chat starts from it.

**Read this before any UI work**, whatever the page. §1 is how to think, §2 is the parts already designed with UV: reuse them as they are instead of asking UV to describe them again. Each part names the UI-list items (`docs/ui-list.md`) that hold UV's own words; this file says what the part is and where its code is, and does not repeat them. The site-wide look (shadows, fields with no pill, switches, a card's bar, the heading gap) is `docs/ui.md`, "The design".

Marked **UV** where UV decided it, *Claude's* where Claude proposed it and UV has not ruled on it.

---

## 1. The rules

1. **One page, in the state everyone sees it** (UV, 3–4 Dec; ui-list 40, 49; DECISIONS 4 Dec, "A tournament is created and edited on its own page"). No pages built for directors alone, no separate create page, no settings page. The director creates and edits on the page players and the public see.
2. **A tap on a part opens its pop-up card** (UV, 4 Dec; ui-list 50). The banner's picture, name, season, date, venues, co-ordinators, QR and status; the cards under the banner; a list; a match on the bracket. The card holds that part's controls and nothing else.
3. **Nothing on the page is there for the director alone** (UV, 4 Dec; ui-list 83: "this page should stay in the state a player will see it. LD edits in pop-ups and see's what player will see at the end"). No empty places, no Add rows, no edit buttons on the page; an empty list reads "Nobody yet". What a director sees after saving is what a player sees.
4. **A setting lives on the card of the thing it changes** (UV, 4 Dec; DECISIONS 4 Dec, "Where a tournament's settings live on its page"). Maximum entrants, fee, entry mode and public visibility on the Confirmed card; progression on the Format card; how a side plays and the reserves on the Team size card; the status on its own badge. **Before adding a setting, find the thing on the page it changes: its card is the setting's home.** A setting with no such thing is an open question (§3), not a reason for a settings page.
5. **Two ways of keeping, by what is edited** (UV, 4 Dec; DECISIONS 4 Dec, "Every pop-up card saves with its own Save button" and "A tournament's entries are kept at once"). A definition (a detail, a rule, a setting) is kept by the card's **Save**, and closing the card keeps nothing. People and lists (adding, moving, withdrawing, Paid, a team's name, players, order, captains, picture) are kept **at once**, with no Save. A card that holds both puts the Save-kept part on a screen of its own (*Claude's*, accepted with the Confirmed card's Entry settings).
6. **A card is titled with the page's own word for its part** (UV, 4 Dec; ui-list 61): Event name, Season name, Venues, Co-ordinators, Win condition, Team size. A card with more than one screen slides between them, each screen past the first with Back; the card closes by the bar at its top.
7. **One look, in shared code** (UV). A change to how something looks goes into the shared stylesheet or script, for every page; never "this page only" or "the sandbox first".
8. **Defined once** (CLAUDE.md §5.7; design `competitions.md` §4). When a card goes live its controls are generated from the settings definitions (`TDCMatchDef`, and `TDCCompetitionDef` once built), each setting saying which card it lives on and how it is kept. *Claude's note:* the sandbox's hand-written lists (`FORMAT`, `ENTRY_MODE`, `PROGRESSION`, `PLAY`, `STATUS_WORDS` from `TDCPosterWords`) copy the live pages' words; they are the specification, not code to copy a third time.
9. **Words come from the live site** (*Claude's practice*). A setting the site already has keeps the live page's label and hint ("Moving between rounds", "I add everybody myself", "Leave blank for no limit…"), so the same setting is never called two things.
10. **Designed with UV one part at a time** (UV, 3–4 Dec; CLAUDE.md §9). A look choice on a sandbox page becomes a switch on the page for UV to try, not a question; what a part is for is still asked. Nothing is built as Claude's choice "for UV to judge".
11. **Built for real on the real page, one card at a time** (CLAUDE.md §9, 30 Oct). The sandbox is the specification. The live tournament page is rebuilt card by card with UV present, behaviour taken from the live page; nothing is ported from the sandbox.

**Where it goes next:** a league's standings page becomes the league director's place to manage its players (UV, DECISIONS 4 Dec); New Match takes the players card for its sides (ui-list 81); the match settings that set up the match stage come next on the create page.

---

## 2. The parts

Reuse these by name. When a part is made or changed, its row here is updated in the same milestone (CLAUDE.md §3). Code: `scripts/sandbox-create.js`, styles at the end of `stylesheets/sandbox.css` (`.mg-*`).

| Part | What it is | Code | UV's words |
|---|---|---|---|
| **Pop-up card** | Rises from the foot over the page: the bar at its top, the title in the display face, the part's controls, a status line, Save (hidden when nothing is kept by Save). Screens slide across; Back on each after the first; the height follows the screen | `openCard(title, body, save)`, `turnCard(title, page, dir)` with `page.tdcSave` and `page.tdcBack`, `dropPage`; `.cc.mg-card`; the site's `TDC.cardOpen`, `cardClose`, `cardTurn`, `cardResize` | 50, 57, 58, 60, 61 |
| **The banner as the editor** | The event's banner on the pool table: picture (with the status badge under it), name, season, date and time (a grey clock), venues (a green pin), co-ordinators, QR. Each a tap target opening its card | `details()`, `drawDetails`, `layTable`, the banner's click handler | 43–48, 50, 53, 55, 56, 66, 69, 96 |
| **Tiles under the banner** | A row of cards, each what is chosen drawn over its name (body face, large), set in; a tap opens its card. Win condition (the number), discipline (its rack), format (its grey drawing), team size (two people, or X:X) | `drawRules`, its `tile()`; `.mg-rules`, `.mg-rule` | 75, 84, 86 |
| **Choice buttons** | Words with no box; the chosen one a green line round it, the hovered one grey; in a centred grid. Team size, how a side plays, status | `.mg-sizes`, `.mg-size` (`.is-on`) | 72, 84, 94, 96 |
| **Picture choices** | The same, each a drawing over its name, all in one row: the disciplines' racks | `disciplineCard`, `rackSvg`, `RACKS`; `.mg-discipline` | 70, 72 |
| **Table to choose from** | Every option as a row of what it means; a tap on a row chooses it, the chosen row a green line round it, its words cream; the steppers it reads under it | `winControls`, `winTable`, `winCells`; `.mg-win-table` | 74, 76 |
| **Grey drawing** | A format drawn small in grey lines only: boxes with no line across, connectors with rounded corners, a league's cross table | `formatSvg`, `knockout`, `crossTable`; `.mg-format-preview` | 73 |
| **Full-width card on the page** | The page's width, a grey line round it, nothing raised. Holds the players, the match settings | `.mg-entities`, `.mg-matches` | 73, 77, 91 |
| **Two lists side by side** | As a scorecard: two columns with a grey line down the middle, each headed in the body face with its count in plain grey (no pill); a row a person (picture with the rating as a badge on its rim, the display name, the full name grey under it) or a team (its picture, name, its players grey); "Nobody yet". Mirrored: the left list right-aligned | `listColumn`, `drawEntities`; `.mg-entity-*` | 77, 81–85 |
| **List card** | A list's own card: its rows (a tap slides to the entry's screen), a grey group at the foot (Withdrawn), the add box, and any settings row at the foot under a grey line | `listCard`, `listPage`; `button.mg-entry` (`personRow`), `.mg-entry-group`, `.mg-entry-settings` | 83, 87, 92 |
| **Add box** | Inside a grey line: a drop-down and the search in one row (the drop-down only when there is a choice), results under it, Add. The search lists the likely ones first (players waiting for a team) and always offers a walk-in by name | `personSearch`, `makePerson`; `.mg-add-box`, `.mg-add-row` | 63, 87 |
| **Rows with a cross** | A person (picture, name, a grey line under it) and the red cross at the card's edge; groups divided by grey lines | `.mg-official`, `.mg-remove`, `.mg-official-group` | 63 |
| **Ordered rows** | A handle (six dots), the number, the person, a Captain switch, the cross. Drag by the handle, or its arrow keys; the first rows up to a limit are in, the rest marked grey (Reserve) | `teamPage` (`dragFrom`, `move`); `.mg-member`, `.mg-drag`, `.mg-captain` | 95 |
| **Person screen** | The picture large with the rating badge at 7:30 on its rim, the display name in the display face, the full name grey, the star as the profile draws it, then the controls | `playerPage`; `.mg-player*` | 78, 80 |
| **Controls kept at once** | Paid (a switch), then the moves as small secondary buttons in a row, Remove red | `entryControls`; `.mg-entry-controls`, `.mg-player-actions` | 80, 88 |
| **Picture screen** | The picture as it shows, Choose a picture (Change once there is one) and Remove; the picture prepared in the browser (square, 512px, re-encoded, location stripped) | `pictureCard`, `teamPicturePage`; `.mg-card-preview`, `.mg-card-row` | 50, 89 |
| **Settings screen** | Fields one under the next, each with the live page's label and hint, its own Save going back to where it came from | `entrySettingsPage`; `.mg-entry-set` | 92 |
| **Role table** | What each role may do, a dot a cell (full, partly, none), a key under it | `ROLE_POWERS`, `ROLE_TABLE`; `.mg-roles` | 63 |
| **Bracket** | The default draw for the confirmed: a column a round, its heading over it, match boxes with what is set in each, grey connectors with rounded corners; a heading or a box opens its card; what differs from the tournament green; a first round with byes "(Prelim)", a Bye box beside a real match, two byes feeding one match left out; sideways scrolling past a draw of 8 on a phone | `drawMatches`, `bracketOf`, `drawSheet`, `ruleCard`; `.mg-bracket`, `.mg-match`, `.mg-round-head` | 90, 91 |
| **Status badge** | The site's `.badge` in the poster's words, coloured as the tournaments' history colours a status | `statusBadge`, `statusCard` | 96 |

---

## 3. Open questions (not decided by UV)

- **Settings no player sees** (paid also confirms, payment per side or per player, the public seeing who has entered, third place, tables, a format's options): which card each lives on, by rule 4, or one card for the rest. Decide before there are many.
- **How a director knows what can be tapped**, since nothing on the page is drawn as an edit control (rule 3): the same small cue on every tappable part, or a "See it as a player" switch, or nothing.
- **A single match's own settings** go below the round, where `competitions.md` §5 stops (DECISIONS 4 Dec, "A tournament's win condition can be set for a round or a single match"). The design takes it before the live page does.
