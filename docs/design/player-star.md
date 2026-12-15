# The player star

The idea behind the star, and what is still open. The spokes, the numbers, the drawing and the rating as they work now: `docs/systems/players.md`, "The player star", "The player's rating" and "The league star".

## The idea

- A star tells a player **where their own game needs work**. It is not a ranking: each spoke is measured against a standard UV sets, what a decent player should reach, never against other players.
- **Starting frames** keep small samples honest. Everybody starts with some frames played exactly at the standard and moves away as real ones come in. With a standard of 50% and 30 starting frames, 60 out of 100 shows 57.7%, 5 out of 5 shows 57.1% and 1 out of 5 shows 45.7%. Every real player is a small sample: a league season gives somebody about 30 frames.
- **The profile is protected, the league is not.** The profile shows both what you did and the steadied figure. The league star has no starting frames: the league is where you feel the heat.

## The sandbox

`/sandbox/star/` (`scripts/sandbox-star.js`) has a slider for each spoke's standard and starting frames, with made-up players. Signed in, real ones are added by search and counted in the browser; nothing is saved, and no real name or number is in the repo. A value UV chooses there is written into `scripts/player-star.js` and then holds on every star and rating.

## Still open

| Question | Now |
|---|---|
| Frames decided by walkover | Left out. *Claude's* |
| Do golden breaks count towards B&F? | Yes. *Claude's* |
| B&F when the match's rules had it off | Not handled: those frames still count as chances, so the player looks worse than they are |
| A spoke for balls in off the break (standard 50%, 10 starting frames) | On no star. The league scorecard does not record how a break went; social and singles matches do. "In" would mean In only, not a scratch or foul (*Claude's*) |

More spokes, better pictures and the 3D ideas: `docs/design/profile-stories.md` (ideas only).
