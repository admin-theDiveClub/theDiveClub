# Demos that run in the phone

**Decided by UV, 14 Dec 2026:** a demo runs in the phone, not on the database. Ending one goes back to the home page. Paying in one is pretended: Pay marks the entry paid and no money moves.

**The rest of this file is Claude's plan; UV said to go ahead with step 1 (14 Dec).** What a demo is for, its four states and its guide are unchanged (`home-cue-sports.md` §5). What fails today is `docs/STATUS-detail.md` DM1.

## 1. How

The phone gets a small copy of the database's own engine, PGlite (PostgreSQL built for the browser, Apache-2.0), with the site's own tables and functions in it and nobody's data. A page in a demo asks that copy instead of `db.thediveclub.org`. So the rules are still written once, in the migrations: the copy is made from them.

Tried on 14 Dec on UV's laptop, in WebKit, outside the repo:

| | Today, on the database | In the browser |
|---|---|---|
| The 651 functions and 88 tables | – | all load unchanged |
| The 20 demos (five kinds, four states) | – | all made, 0.03 to 0.4 s each |
| A tap | 0.7 to 4.4 s (live, 13 Dec) | 0.01 to 0.04 s |
| Opening the first page | about 2 s | about 2.3 s, plus the download the first time |
| Download | none | about 5 MB, once, then kept |

**Not known until tried on UV's iPhone:** how long the engine takes to start there, and whether iOS gives it the memory (the test on the laptop, outside a browser, used about 340 MB). That is step 1, before anything is built on it.

What the copy needs besides the migrations: the roles and the few `auth`, `storage`, `realtime` and `extensions` functions Supabase gives; the trigger on `auth.users` that makes a new account's player; the fixed rows (titles and their groups, competition role types); `row_security` left on.

Version 0.3 of PGlite, not the newest: it is PostgreSQL 17, as production is.

## 2. Steps, one at a time, a test after each

| | Step | UV's test |
|---|---|---|
| 1 | **The engine on the iPhone** (built 14 Dec, waiting on UV's times): `/sandbox/demo-engine/`, linked from nowhere, starts it, makes the 20 demos and scores a match, with the times on the screen | Open it on the iPhone and read out the times. If it fails there, stop and choose again |
| 2 | **The copy made from the migrations.** The tool is there (`tools/demo-db/make.mjs`, writing `src/resources/demo/site.txt`); left: `npm run check` fails if a migration is newer than it | None |
| 3 | **Demos from the home page.** `scripts/demo.js` asks the copy. Its acts are still kept in the tab and run again when the scorecard opens, so the demo goes from page to page. End the demo and a reload go to the home page | Each kind at each state; End the demo |
| 4 | **What is pretended:** pictures and the rules PDF stay in the phone; Pay marks paid; messages say sent; a made-up player's profile and the TV page open inside the demo | Add a picture, pay, tap a face, open the TV page |
| 5 | **The switch on a real event.** Turning it on copies that event into the phone once: its players, draw and results, only what the person may already see. Then as a demo | On a real tournament: the switch, do your worst, reload |
| 6 | **The old way goes:** `tdc_demo` and its helpers leave the database, once 3 to 5 are live | None |

Each step's page check taps through every part, not only opens it: that is how the failures of 13 Dec were missed.

## 3. UV's answers, 14 Dec

1. **Somebody not signed in may try a demo.**
2. **Share in a demo** shows the same picture, marked Demo, its code leading to the home page.
3. **The player search finds everybody on the site when there is a connection**, and without one the made-up people, you, and whoever is on the event. A real person chosen is copied into the phone: name and picture, and nothing is sent to them. *To settle in step 3:* the site's search answers signed-in people only, so somebody not signed in finds the made-up ones.

## 4. The AI import

`ai-import.md` §4 opens a link as a demo, and its Keep it makes the demo real. Keep it would send the demo's list of acts to the database to run once for real; the list is still there, so nothing in that plan is lost.
