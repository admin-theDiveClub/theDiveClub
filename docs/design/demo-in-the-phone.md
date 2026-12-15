# Demos that run in the phone: what was settled

Built. How it works: `docs/systems/foundations.md`, "Demo mode". What a demo is for, its four states and its guide: `home-cue-sports.md` §5.

**UV's decision:** a demo runs in the phone, not on the database. Ending one goes back to the home page. Paying in one is pretended: Pay marks the entry paid and no money moves.

## 1. Why in the phone

A tap takes hundredths of a second in the phone; on the database it took 0.7 to 4.4 s. The rules are still written once, because the phone's copy of the database is made from the migrations. The cost is about 5 MB, once, and about 4 s the first time on an iPhone.

## 2. The steps

All built. The code names them by number.

| Step | What |
|---|---|
| step 1 | The engine tried on an iPhone (`/sandbox/demo-engine/`, linked from nowhere) |
| step 2 | The copy made from the migrations: `npm run demo` |
| step 3 | Made-up demos from the home page |
| step 4 | What is pretended: pictures, the rules document, Pay, messages, a made-up player's profile, the TV page |
| step 5 | The switch on a real event: only what the person may already see is copied |
| step 6 | The old way, on the database, removed |

A demo's check taps through every part, not only opens it.

## 3. UV's answers

1. **Somebody not signed in may try a demo.**
2. **Share in a demo** shows the same picture, marked Demo, its code leading to the home page.
3. **The player search finds everybody on the site when there is a connection**; without one, the made-up people, you, and whoever is on the event. A real person chosen is copied into the phone, name and picture, and nothing is sent to them. Somebody not signed in finds only the made-up ones, and the pop-up says so.

## 4. The AI import

`ai-import.md` §4: a link opens as a demo, and Keep it would make it real by sending the demo's list of acts to the database to run once. Not built.
