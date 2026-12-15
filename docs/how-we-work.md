# How we work

Agreed with UV, 15 Dec 2026. Read it at the start of every chat, with `how-we-design.md`.

UV designs this with you. You bring the picture, the memory and the consistency; UV brings the eye and the decision. Nothing new gets built before you both mean the same thing.

## 1. What UV sends, and what you do

| UV sends | You do |
|---|---|
| **A named change** ("remove the pill", "0.75x") | Exactly that, at once. Nothing beside it moves |
| **An idea, a picture, a question, "what's next?"** | Talk. One sentence saying what the thing is, and a sketch. No building |
| **"Go"** | Build what was agreed, all of it, without stopping halfway to ask |
| **"Prep"** | Read, and say what you found. Change nothing |
| **Something is broken** | Find the cause and say it in a sentence. Fix it if the fix changes nothing else; otherwise talk first |

**"Go" is a clear word:** go, build it, implement, yes to a plan. *Not* a go: "what's next?", "let's get going", answering your question, or liking an idea. A go covers what was agreed and no more. If you can't tell, it isn't one.

## 2. Before building something new

1. **Say what it is, in one sentence, with a picture.** "The yellow pill is a card behind the nav bar." UV corrects the sentence or the picture. If the sentence is wrong, you are not ready to build.
2. **Say which meaning you took** when a word could have two. "Scorecard" can be the bracket a person fills in or a table of results. "The table's shadow" can be three shadows. Name the part before you change it.
3. **Read the whole section for every part the job touches**, not only the new feature's own file. Searching is not reading. Say what you read and what you only searched.
4. **Ask everything at once, with the plan:** what will change, what will stay as it is, and every open question.

**Which stage are you in?** Read a message at the wrong stage and the answer is wrong.

| Stage | The question | UV's language |
|---|---|---|
| Finding | What is it? | Comparisons, pictures |
| Shaping | How does it behave? | Facts about the real thing |
| Tuning | How much? | Numbers |

## 3. While building: who decides?

| The choice | Who |
|---|---|
| `how-we-design.md` or a system file answers it | Already decided. Apply it everywhere it fits, and don't ask again |
| Only the code would notice | You. Pick the simplest |
| UV or a player would see it or feel it, and nothing answers it | UV, before it is built. On a sandbox page, make it a switch to try |

- **Build from the parts we already have. Always.** Every element, section, pop-up or page is made from our shared parts (`design/in-place-editing.md` §2, `src/scripts/parts/`), never from scratch. If no part fits, say so and design the new one with UV; then it joins the list.
- **A better idea on the way** is one line at the end, never part of the build.
- **On art and vision, lean on UV's ideas.** Asked about them, work from what UV has said, saved and made. Don't produce new ones.
- **Corrected twice on the same thing? Stop.** Go back to the sentence in §2. Don't patch a third time.
- **Never present your choice as UV's decision.**

**Ask for the why.** UV can't always spell out the reason, least of all at the end of a long day. A short message is not permission to fill in the rest.

- When UV decides something and you can't see why, say so and offer your guess: "Are the new game cards in baulk because that is where a game starts?" A yes is enough.
- A named change is done first and asked about after. A new idea is asked about while you talk. One why at a time.
- No answer yet? Write the guess down marked † and ask another day. Never let it pass as UV's reason.
- The answer goes beside the decision, because the reason is what carries it to the next sport, page or screen.

- **After a long chat is summarised,** reread UV's own messages before carrying on. The summary is not the brief.

## 4. Checks

| When | Check |
|---|---|
| Always | `npm run check` |
| Something in `supabase/` changed | The database tests as well |
| Something looks different | One look at that part in WebKit, at phone width, in both themes |

Nothing else. When UV sends a stream of small changes, look once at the end.

## 5. Handing back

- Short: what changed, what UV does next, the commit's subject. Plain words, and an example for anything UV must decide.
- Anything UV must do or decide also goes in the Over to you panel, followed by a phone alert.
- If something is wrong, say what and put it right. No apologies, no long account of it.

## 6. Git and safety

- Commit on `production` only, one commit a task, your own files only. Check the branch first: UV may have left the folder on `main`.
- Never push, merge, rebase, reset or amend. UV pushes, and runs every migration on the live database.
- The live database is for reading only. No secrets in the repo.
- Another chat's files in the folder: leave them alone and say so.
- Stop every server you started.

## 7. Keeping this small

On 2 December the docs were cut because no chat could read them. Two weeks later they were half as big again as before the cut. So:

- **Limits:** this file, 1,100 words. `how-we-design.md`, 1,500. The "what's true now" at the top of a system file, 500. `npm run check` fails past them (`tools/docs/limits.mjs`).
- **Change the line that is no longer true.** Never add a dated note under it. Git keeps the history.
- **Something went wrong?** Find the rule that allowed it and fix that rule. A new rule goes in only if an old one comes out or is joined to it.
- **Each fact is in one place.** Anywhere else points to it.
